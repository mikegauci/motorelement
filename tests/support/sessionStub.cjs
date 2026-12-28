const { session } = require("./authStub.cjs");

const database = { from: null };

module.exports = {
  database,
  createClient: async () => ({
    from: (table) => database.from(table),
    auth: {
      getUser: async () => ({ data: { user: session.user } }),
      getClaims: async () => ({ data: { claims: session.user && { sub: session.user.id, amr: [{ method: session.method ?? "otp" }] } } }),
    },
  }),
};
