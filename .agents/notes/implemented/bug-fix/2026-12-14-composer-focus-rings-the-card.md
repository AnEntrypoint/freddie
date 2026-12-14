# Agent Note: keyboard focus rings the composer card

Status: implemented

## Problem

Focusing the composer drew a square 2 px outline around the transparent textarea, inset inside the 22 px rounded card. The corners of the outline stuck out of the card's curve and the ring cut off the card's padding, so a selected prompt box looked broken.

## Decision

The textarea keeps no outline of its own. The card takes the focus treatment when it contains the focus-visible textarea: its border becomes the primary state colour and gains a 1 px ring, so the indicator follows the card's radius and stays a visible keyboard focus cue.

## Witness

A Chromium page loading the shipped stylesheet with the card markup, textarea focused by keyboard: before, a square blue box inside the rounded card; after, the rounded card outlined end to end.

## Alternatives considered

**Round the textarea's outline.** The textarea is an inset overlay with square geometry; a radius would still not match the card edge.
