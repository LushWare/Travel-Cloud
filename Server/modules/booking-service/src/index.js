// [monolith] env is loaded once per service by Server/src/env.js
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import bookingRoutes from './routes/booking.routes.js';
import { extractUser } from './middleware/auth.js';
import errorHandler from './middleware/errorHandler.js';
import { correlationId, requestLogger } from './middleware/requestLogger.js';
import logger from './config/logger.js';

const app = express();
const PORT = globalThis.__monolithEnv["booking-service"].PORT || 3005;

app.use(helmet());
app.use(cors({ origin: globalThis.__monolithEnv["booking-service"].CLIENT_URL || '*', credentials: true }));
// Request ID + structured logging (replaces morgan)
app.use(correlationId);
app.use(requestLogger);
app.use(express.json());
app.use(cookieParser());
app.use(extractUser);

app.use('/api/v1/bookings', bookingRoutes);

app.get('/health', (req, res) => res.json({ status: 'ok', service: 'booking-service' }));
app.use(errorHandler);

app.listen(PORT, () => logger.info({ port: PORT }, 'booking-service started'));
