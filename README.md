# Turbine siting demo

Where can wind turbines stand on narrow parcels, and what does each layout cost in earth moved and in neighbours' land touched? This page works it out in the browser and lets a person decide.

![The demo: site map with turbines, access roads and controls](screenshot.png)

**The site, terrain and turbine are invented.** This is a small rebuild of tools I worked on for a freelance wind farm project. That project is confidential, so nothing from it appears here.

## Try it

Download the repository and open `index.html` in a browser. There is nothing to install.

## What it does

1. Starts from the parcels the client owns.
2. Removes everything too close to homes, roads and the power line.
3. Tries crane pads at different angles, and calculates the earth to move for each one.
4. Picks a layout and draws the access roads.

You can drag a turbine and see which rule it breaks, save layouts and compare them, and download the drawing as DXF.

The free satellite terrain is corrected with survey points. One survey point in five is hidden, to measure how far the result can be trusted.

## What it leaves out

- Wind and energy yield are not modelled.
- Side slopes, soil and drainage are not in the earth figure.
- The distances are round example values, not the law of any country. Do not build from it.

## Files

| File | What it holds |
| --- | --- |
| `engine.js` | Terrain, rules, search, roads and DXF export. Runs in the browser and in Node |
| `index.html` | The page: map, controls, charts |
| `test.js` | Checks 30 layouts against every rule: `node test.js` |

## How it was built

Built with Claude Code, based on what I learned on the original project.

Vlad-Daniel Armaselu, Brașov, Romania · [LinkedIn](https://www.linkedin.com/in/vdarmaselu/)
