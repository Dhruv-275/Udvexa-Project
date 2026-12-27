import mongoose from 'mongoose';
import { env } from './env.js';

interface MongooseCache {
  conn: typeof mongoose | null;
  promise: Promise<typeof mongoose> | null;
  uri?: string;
}

const g = globalThis as unknown as { __udvexaMongoose?: MongooseCache };
const cache: MongooseCache = g.__udvexaMongoose ?? (g.__udvexaMongoose = { conn: null, promise: null });

export async function connectDatabase(uri = env.MONGODB_URI) {
  mongoose.set('strictQuery', true);

  if (mongoose.connection.readyState === 1 && cache.uri === uri) {
    return mongoose;
  }

  if (cache.promise && cache.uri === uri) {
    return cache.promise;
  }

  const attempts = env.NODE_ENV === 'development' ? 60 : 3;
  cache.uri = uri;
  cache.promise = (async () => {
    for (let i = 1; ; i += 1) {
      try {
        const conn = await mongoose.connect(uri, {
          serverSelectionTimeoutMS: 5000,
          socketTimeoutMS: 45000,
          maxPoolSize: 10,
        });
        cache.conn = conn;
        return conn;
      } catch (error) {
        if (i >= attempts) {
          cache.promise = null;
          cache.conn = null;
          throw error;
        }
        console.log('Waiting for MongoDB...');
      }
    }
  })();

  return cache.promise;
}
