import { useGetContent } from "@workspace/api-client-react";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

export default function Characters() {
  const { data: content, isLoading, isError } = useGetContent();

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2]">
        Loading...
      </div>
    );
  }

  if (isError || !content) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[#FAF7F2] px-6 text-center">
        <div>
          <h1 className="text-3xl font-bold">We couldn’t load this page.</h1>
          <p className="mt-3 text-black/60">Please refresh or try again later.</p>
        </div>
      </div>
    );
  }

  return (
    <div
      className="min-h-screen flex flex-col bg-[#FAF7F2] text-black"
      style={{ "--theme-accent": content.accentColor } as React.CSSProperties}
    >
      <SiteHeader />
      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-6 pb-16 pt-12 text-center md:pb-24 md:pt-20">
          <p className="text-xs font-bold uppercase tracking-[0.24em] text-black/45">
            The story’s cast
          </p>
          <h1 className="mt-5 text-5xl font-bold tracking-tight md:text-7xl">
            {content.charactersTitle}
          </h1>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-black/60">
            {content.charactersSubtitle}
          </p>
        </section>

        <section className="border-t border-black/10 bg-white px-6 py-16 md:py-24">
          {content.characters.length > 0 ? (
            <div className="mx-auto grid max-w-6xl gap-8 sm:grid-cols-2 lg:grid-cols-3">
              {content.characters.map((character) => (
                <article
                  key={character.id}
                  className="border border-black/10 bg-[#FAF7F2]"
                >
                  {character.imageUrl ? (
                    <img
                      src={character.imageUrl}
                      alt={character.name}
                      className="aspect-[4/5] w-full object-cover"
                    />
                  ) : (
                    <div className="aspect-[4/5] w-full bg-[#eee8de]" />
                  )}
                  <div className="p-6">
                    {character.role && (
                      <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--theme-accent)]">
                        {character.role}
                      </p>
                    )}
                    <h2 className="mt-2 text-2xl font-bold">{character.name}</h2>
                    {character.bio && (
                      <p className="mt-4 leading-relaxed text-black/65">
                        {character.bio}
                      </p>
                    )}
                  </div>
                </article>
              ))}
            </div>
          ) : (
            <p className="text-center text-black/50">
              Character profiles will appear here soon.
            </p>
          )}
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
