const path = require("node:path");
const server = require(path.resolve(__dirname, "../../node_modules/next/server.js"));

const deferred = [];

module.exports = {
  deferred,
  runDeferred: async () => {
    while (deferred.length) await deferred.shift()();
  },
  NextResponse: server.NextResponse,
  NextRequest: server.NextRequest,
  after: (run) => deferred.push(run),
};
