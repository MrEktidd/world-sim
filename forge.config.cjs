module.exports = {
  packagerConfig: {
    asar: true,
    executableName: 'World Sim',
    ignore: [/^\/(?:\.git(?:hub)?|docs|tests|scripts|out|test-results)(?:\/|$)/, /^\/package-lock\.json$/]
  },
  makers: [{ name: '@electron-forge/maker-zip', platforms: ['win32'] }]
};
