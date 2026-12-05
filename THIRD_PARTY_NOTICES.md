# Third-party notices

## Stockfish.js 19.0.1

The browser chess opponent uses the single-threaded lite WebAssembly build from the npm package
[`stockfish@19.0.1`](https://www.npmjs.com/package/stockfish), maintained by Nathan Rugg and
contributors. The engine is based on Stockfish 19.

The package's engine code is licensed under GNU General Public License version 3.0 (GPL-3.0).
The engine is copied unmodified during `npm install` into `public/stockfish/` so the browser
can load it as a Web Worker. The original package and source are available at:

- https://github.com/nmrugg/stockfish.js
- Full license text is included at [`LICENSES/Stockfish-GPL-3.0.txt`](LICENSES/Stockfish-GPL-3.0.txt).
- https://www.gnu.org/licenses/gpl-3.0.html

The lite single-threaded build is approximately 1.7 MB and does not require cross-origin
isolation headers. It is smaller and weaker than the full Stockfish build.
