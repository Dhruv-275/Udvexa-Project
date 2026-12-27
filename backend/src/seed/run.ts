import mongoose from 'mongoose';
import { connectDatabase } from '../config/db.js';
import { seedDatabase } from './seed.js';

await connectDatabase();
await seedDatabase();
await mongoose.disconnect();
