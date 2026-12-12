import { Link, Outlet } from 'react-router';

import { ChalkTextureFilter } from './Mark';

/** One narrow column: it reads well full-screen and when two tabs sit side by side. */
export function Layout() {
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-5 pb-12">
      <ChalkTextureFilter />
      <header className="py-5">
        <Link to="/" className="type-chalk text-xl font-extrabold">
          NexPlay
        </Link>
      </header>
      <main className="flex-1">
        <Outlet />
      </main>
    </div>
  );
}
