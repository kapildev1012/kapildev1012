#!/bin/sh
# Copies only what the page needs into site/ (no server, tests or documents).
set -e
cd "$(dirname "$0")/.."
rm -rf site && mkdir site
cp index.html style.css project.js app.js keep.js health-tab.js results-tab.js lab.js plot.js campus.js campus3d.js controllers.js sensors.js signs.js sim.js world.js site/
cp -R game twin research img site/
