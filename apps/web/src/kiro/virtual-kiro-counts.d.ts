// The build's own module of Kiro counts (apps/web/vite/kiro-counts.ts).
declare module 'virtual:kiro-counts' {
  const counts: import('./kiro-types.ts').KiroPageCounts;
  export default counts;
}
