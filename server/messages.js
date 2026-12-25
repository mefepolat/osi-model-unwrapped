// Keeps each visitor's messages apart, so nobody sees what someone else wrote.
// The browser makes up a random id and sends it along as X-Visitor-Id.

const VISITOR_ID = /^[0-9a-f]{32}$/;
const MESSAGES_SHOWN = 3;
const VISITORS_KEPT = 1000;
const WELCOME = [{ id: 1, text: 'Hello from the server' }];

export function createMessageStore() {
  const listsByVisitor = new Map();

  function list(visitorId) {
    return listsByVisitor.get(visitorId) ?? WELCOME;
  }

  function add(visitorId, text) {
    const messages = list(visitorId);
    const saved = { id: messages.at(-1).id + 1, text };
    // Without a valid id there is no private list to put it in.
    if (!VISITOR_ID.test(visitorId)) return saved;

    // Deleting first moves this visitor to the end, so the oldest are dropped first.
    listsByVisitor.delete(visitorId);
    listsByVisitor.set(visitorId, [...messages, saved].slice(-MESSAGES_SHOWN));
    if (listsByVisitor.size > VISITORS_KEPT) listsByVisitor.delete(listsByVisitor.keys().next().value);
    return saved;
  }

  return { list, add };
}
