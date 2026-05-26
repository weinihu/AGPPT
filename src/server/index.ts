import "dotenv/config";
import { createApp } from "./app";

const port = Number(process.env.PORT ?? 3001);
const host = process.env.HOST ?? "127.0.0.1";

const server = createApp().listen(port, host, () => {
  console.log(`AutomaticGeneratePPT API listening at http://${host}:${port}`);
});

server.requestTimeout = 0;
server.timeout = 0;
