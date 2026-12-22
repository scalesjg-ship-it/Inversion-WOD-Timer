/**
 * Vega OS v1 has no incoming TCP server. Logo upload and the phone remote
 * already catch a missing listener and show their fallbacks.
 */
const unavailable = {
  createServer() {
    throw new Error('Wi-Fi TCP is not available on this Vega TV.');
  },
  createConnection() {
    throw new Error('Wi-Fi TCP is not available on this Vega TV.');
  },
};

export default unavailable;
