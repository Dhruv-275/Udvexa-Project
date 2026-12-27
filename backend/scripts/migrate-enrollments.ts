/** Safe idempotent enrollment backfill script. Defaults to --dry-run unless --apply is explicitly passed. */
import mongoose from 'mongoose';
import { env } from '../src/config/env.js';
import { migrateLegacyEnrollments } from '../src/modules/enrollments/enrollment.service.js';

const apply = process.argv.includes('--apply');

await mongoose.connect(env.MONGODB_URI, { serverSelectionTimeoutMS: 5000 });
const report = await migrateLegacyEnrollments({ dryRun: !apply });
console.log(JSON.stringify(report, null, 2));
await mongoose.disconnect();
