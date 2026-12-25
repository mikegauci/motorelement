const session = { user: null, staff: false };
const staffSession = async () => (session.staff ? { user: session.user, sid: "sid", recent: true } : null);

module.exports = {
  session,
  staffSession,
  identity: async () => ({ user: session.user, sid: null, verified: 0 }),
  getSessionUser: async () => (session.user?.email_confirmed_at ? session.user : null),
  requireAdmin: async () => session.user,
  audit: async () => undefined,
};
