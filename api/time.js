// Returns the server's clock. Phones use it to correct a wrong date/time, so messages from a phone whose clock is off
// still sort at the bottom of the chat instead of far up in the past.
export default function handler(req, res) {
  res.statusCode = 200;
  res.setHeader("Content-Type", "application/json");
  res.setHeader("Cache-Control", "no-store");
  res.end(JSON.stringify({ now: Date.now() }));
}
