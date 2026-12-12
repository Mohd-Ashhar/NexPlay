import {
  roomCodeParamsSchema,
  type CreateGameResponse,
  type GetGameResponse,
  type JoinGameResponse,
} from '@ttt/shared';
import { Router, type Request, type Response } from 'express';

import { parseBearerToken } from '../auth/seat-token';
import type { GameService } from '../services/game.service';

/**
 * REST adapter for session establishment. Each handler validates its input, extracts the optional
 * seat token, delegates to the GameService and serialises the result. No game rules live here.
 * Express 5 forwards rejected promises to the error handler, so handlers need no try/catch.
 */
export function createGamesRouter(gameService: GameService): Router {
  const router = Router();

  router.post('/games', async (_req: Request, res: Response<CreateGameResponse>) => {
    res.status(201).json(await gameService.createGame());
  });

  router.post('/games/:roomCode/join', async (req: Request, res: Response<JoinGameResponse>) => {
    const { roomCode } = roomCodeParamsSchema.parse(req.params);
    const token = parseBearerToken(req.get('authorization'));
    res.status(200).json(await gameService.joinGame(roomCode, token));
  });

  router.get('/games/:roomCode', async (req: Request, res: Response<GetGameResponse>) => {
    const { roomCode } = roomCodeParamsSchema.parse(req.params);
    const token = parseBearerToken(req.get('authorization'));
    res.status(200).json(await gameService.getGame(roomCode, token));
  });

  return router;
}
