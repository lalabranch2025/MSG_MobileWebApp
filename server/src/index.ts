import { createHttpServer } from './http.js';

const port = Number(process.env.PORT || 3001);
const host = process.env.HOST || '127.0.0.1';
const http = createHttpServer();
http.listen(port, host, () => console.log(`SportVerse server: http://${host}:${port}`));
