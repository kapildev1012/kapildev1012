/* Which project this copy is. Drone 1 and Drone 2 differ here, so their saved drones, settings and ports never mix.
   key: the name of the saved drone in a browser. port: the address of the local server. */
(function (root) {
  const PROJECT = { name: 'Drone 2', about: 'for advanced work', key: 'kamand-drone-2', port: 8125 };
  if (typeof module !== 'undefined') module.exports = PROJECT; else root.PROJECT = PROJECT;
})(typeof window !== 'undefined' ? window : globalThis);
