import { updateAttributes } from "./attributes.js";
import { createDOMElement } from "./createDOMElement.js";
import { assignRef, flattenVNodes, getChildNodes, getNamespaceURI, getWebJSXChildNodeCache, getWebJSXProps, isNonBooleanPrimitive, isVElement, setWebJSXChildNodeCache, setWebJSXProps, } from "./utils.js";
export function applyDiff(parent, vnodes) {
    const newVNodes = flattenVNodes(vnodes);
    const newNodes = diffChildren(parent, newVNodes);
    const props = getWebJSXProps(parent);
    props.children = newVNodes;
    setWebJSXChildNodeCache(parent, newNodes);
}
function diffChildren(parent, newVNodes) {
    const parentProps = getWebJSXProps(parent);
    const oldVNodes = parentProps.children ?? [];
    if (newVNodes.length === 0) {
        if (oldVNodes.length > 0) {
            parent.innerHTML = "";
            return [];
        }
        else {
            return [];
        }
    }
    const changes = [];
    let keyedMap = null;
    const originalChildNodes = getWebJSXChildNodeCache(parent) ?? getChildNodes(parent);
    let hasKeyedNodes = false;
    let nodeOrderUnchanged = true;
    for (let i = 0; i < newVNodes.length; i++) {
        const newVNode = newVNodes[i];
        const oldVNode = oldVNodes[i];
        const currentNode = originalChildNodes[i];
        const newKey = isVElement(newVNode) && !(newVNode instanceof Node) ? newVNode.props.key : undefined;
        if (newKey !== undefined) {
            if (!keyedMap) {
                hasKeyedNodes = true;
                keyedMap = new Map();
                for (let j = 0; j < oldVNodes.length; j++) {
                    const matchingVNode = oldVNodes[j];
                    if (matchingVNode instanceof Node || !isVElement(matchingVNode))
                        continue;
                    const key = matchingVNode.props.key;
                    if (key !== undefined) {
                        const node = originalChildNodes[j];
                        keyedMap.set(key, { node, oldVNode: matchingVNode });
                    }
                }
            }
            const keyedNode = keyedMap.get(newKey);
            if (keyedNode && keyedNode.oldVNode.tagName === newVNode.tagName) {
                if (keyedNode.oldVNode !== oldVNode) {
                    nodeOrderUnchanged = false;
                }
                changes.push({
                    type: "update",
                    node: keyedNode.node,
                    newVNode,
                    oldVNode: keyedNode.oldVNode,
                });
            }
            else {
                nodeOrderUnchanged = false;
                changes.push({ type: "create", vnode: newVNode });
            }
        }
        else {
            if (!hasKeyedNodes &&
                canUpdateVNodes(newVNode, oldVNode) &&
                currentNode) {
                changes.push({
                    type: "update",
                    node: currentNode,
                    newVNode,
                    oldVNode,
                });
            }
            else {
                nodeOrderUnchanged = false;
                changes.push({ type: "create", vnode: newVNode });
            }
        }
    }
    if (changes.length) {
        const { nodes, lastNode: lastPlacedNode } = applyChanges(parent, changes, originalChildNodes, nodeOrderUnchanged);
        while (lastPlacedNode?.nextSibling) {
            parent.removeChild(lastPlacedNode.nextSibling);
        }
        return nodes;
    }
    else {
        return originalChildNodes;
    }
}
function canUpdateVNodes(newVNode, oldVNode) {
    if (oldVNode === undefined)
        return false;
    if (isNonBooleanPrimitive(newVNode) && isNonBooleanPrimitive(oldVNode)) {
        return true;
    }
    else {
        if (newVNode instanceof Node) {
            return true;
        }
        if (oldVNode instanceof Node) {
            return false;
        }
        if (isVElement(oldVNode) && isVElement(newVNode)) {
            const oldKey = oldVNode.props.key;
            const newKey = newVNode.props.key;
            return (oldVNode.tagName === newVNode.tagName &&
                ((oldKey === undefined && newKey === undefined) ||
                    (oldKey !== undefined && newKey !== undefined && oldKey === newKey)));
        }
        else {
            return false;
        }
    }
}
function isInPlace(parent, node, lastPlacedNode) {
    const expected = lastPlacedNode ? lastPlacedNode.nextSibling : parent.firstChild;
    return node.parentNode === parent && node === expected;
}
function applyChanges(parent, changes, originalNodes, nodeOrderUnchanged) {
    const nodes = [];
    let lastPlacedNode = null;
    for (const change of changes) {
        if (change.type === "create") {
            let node = undefined;
            if (change.vnode instanceof Node) {
                node = change.vnode;
                if (isInPlace(parent, node, lastPlacedNode)) {
                    lastPlacedNode = node;
                    nodes.push(node);
                    continue;
                }
            }
            else if (isVElement(change.vnode)) {
                node = createDOMElement(change.vnode, getNamespaceURI(parent));
            }
            else {
                node = document.createTextNode(`${change.vnode}`);
            }
            if (!lastPlacedNode) {
                parent.prepend(node);
            }
            else {
                parent.insertBefore(node, lastPlacedNode.nextSibling ?? null);
            }
            lastPlacedNode = node;
            nodes.push(node);
        }
        else {
            const { node, newVNode, oldVNode } = change;
            if (newVNode instanceof Node) {
                if (newVNode !== node) {
                    if (node.parentNode === parent) {
                        parent.replaceChild(newVNode, node);
                    }
                    else if (newVNode.parentNode !== parent) {
                        parent.insertBefore(newVNode, lastPlacedNode?.nextSibling ?? null);
                    }
                }
                lastPlacedNode = newVNode;
                nodes.push(newVNode);
                continue;
            }
            if (isVElement(newVNode)) {
                const oldProps = oldVNode?.props || {};
                const newProps = newVNode.props;
                updateAttributes(node, newProps, oldProps);
                if (newVNode.props.key !== undefined) {
                    node.__webjsx_key = newVNode.props.key;
                }
                else {
                    if (oldVNode.props?.key) {
                        delete node.__webjsx_key;
                    }
                }
                if (newVNode.props.ref) {
                    assignRef(node, newVNode.props.ref);
                }
                if (!newProps.dangerouslySetInnerHTML && newProps.children != null) {
                    const childNodes = diffChildren(node, newProps.children);
                    setWebJSXProps(node, newProps);
                    setWebJSXChildNodeCache(node, childNodes);
                }
            }
            else {
                if (newVNode !== oldVNode) {
                    node.textContent = `${newVNode}`;
                }
            }
            if (!nodeOrderUnchanged) {
                if (!lastPlacedNode) {
                    if (node !== originalNodes[0]) {
                        parent.prepend(node);
                    }
                }
                else {
                    if (lastPlacedNode.nextSibling !== node) {
                        parent.insertBefore(node, lastPlacedNode.nextSibling ?? null);
                    }
                }
            }
            lastPlacedNode = node;
            nodes.push(node);
        }
    }
    return { nodes, lastNode: lastPlacedNode };
}
