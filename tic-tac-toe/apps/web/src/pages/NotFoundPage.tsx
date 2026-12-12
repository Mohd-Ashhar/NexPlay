import { Link } from 'react-router';

/** Shared "nothing here" content: an unknown route, or a room code that matches no game. */
export function NotFoundContent({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="pt-8">
      <h1 className="type-chalk text-4xl leading-tight font-extrabold sm:text-5xl">{title}</h1>
      <p className="text-chalk-dim mt-3 text-lg">{detail}</p>
      <Link
        to="/"
        className="border-chalk/70 hover:border-chalk mt-8 inline-flex min-h-12 items-center rounded-md border-2 px-5 font-bold"
      >
        Go to the start page
      </Link>
    </div>
  );
}

export function NotFoundPage() {
  return (
    <NotFoundContent
      title="This page doesn't exist"
      detail="Start a new game or join one with a room code from the start page."
    />
  );
}
