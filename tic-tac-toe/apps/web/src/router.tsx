import { createBrowserRouter, type RouteObject } from 'react-router';

import { Layout } from './components/Layout';
import { GamePage } from './pages/GamePage';
import { HomePage } from './pages/HomePage';
import { NotFoundPage } from './pages/NotFoundPage';

export const routes: RouteObject[] = [
  {
    element: <Layout />,
    children: [
      { index: true, element: <HomePage /> },
      // The shareable invite link: /game/K7MP2Q
      { path: 'game/:roomCode', element: <GamePage /> },
      { path: '*', element: <NotFoundPage /> },
    ],
  },
];

export const router = createBrowserRouter(routes);
