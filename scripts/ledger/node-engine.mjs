// headless engine in Node, same setup as src/master/worker.js (bootCore of src/sim/node.js)
import { bootCore } from "../../src/sim/node.js";
export const g = bootCore();
