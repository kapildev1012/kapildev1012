/* Which project this copy is. Drone 1 and Drone 2 differ here, so their saved drones, settings and ports never mix.
   key: the name of the saved drone in a browser. port: the address of the local server. */
(function (root) {
  const PROJECT = { name: 'Drone 1', about: 'the original', key: 'kamand-drone', port: 8124 };
  if (typeof module !== 'undefined') module.exports = PROJECT; else root.PROJECT = PROJECT;
})(typeof window !== 'undefined' ? window : globalThis);
