// The value model that ships is the one src/engine/versions.js names: 2.2.34 went live with another one. node tests/engine-model-id.mjs
import { createHash } from "node:crypto";
import { ENGINE_MODEL } from "../src/sim/bots/engine-model.js";
import { ENGINE_VERSIONS, CURRENT } from "../src/engine/versions.js";
const { made, ...trees } = ENGINE_MODEL, v = ENGINE_VERSIONS[CURRENT];
const id = createHash("sha256").update(JSON.stringify(trees)).digest("hex").slice(0, 10), ok = v?.modelId?.length >= 6 && id.startsWith(v.modelId);
console.log(`${ok ? "PASS" : "FAIL"}: ${CURRENT} names model ${v?.modelId} (${v?.model}), the file holds ${id}`);
process.exit(ok ? 0 : 1);
