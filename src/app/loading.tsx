/** Shown the moment a link is tapped, while the next page's server render arrives. */
export default function Loading() {
  const bar = "rounded-md bg-hairline animate-skeleton";
  return (
    <div aria-busy="true" aria-label="Loading" className="mx-auto w-full max-w-[720px] pt-2">
      <div className={`${bar} mx-auto h-12 w-4/5`} />
      <div className={`${bar} mx-auto mt-3 h-12 w-3/5`} />
      <div className={`${bar} mx-auto mt-8 h-4 w-11/12`} />
      <div className={`${bar} mx-auto mt-2 h-4 w-3/4`} />
      <div className="panel mt-10 h-[196px] animate-skeleton" />
    </div>
  );
}
