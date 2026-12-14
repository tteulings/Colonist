// w55 the BASIS rule set: one set of basic rules for both basic bots, the Basic bot ("beginner": the simple dials) and the Simple rules bot ("simple"),
// the same rules the Basis tier teaches (src/rule-tiers.js). Data only.
//   spotTie  "kinds": a start spot ties on dots -> more kinds of resource | "node": the first one
//   build    "city": a city before a settlement | "settlement": a settlement before a city
//   robber   "leader": the leader's tile with the most dots, never your own | "busiest": the tile that blocks the most opponent production
export const BASIS = { spotTie: "kinds", build: "city", robber: "leader" };
