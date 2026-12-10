import { MongoBinary } from 'mongodb-memory-server-core';
import { binaryDirectory } from '../server/database.js';

process.env.MONGOMS_RUNTIME_DOWNLOAD = 'true';
await MongoBinary.getPath({ downloadDir: binaryDirectory });
console.log('Local MongoDB is ready.');
