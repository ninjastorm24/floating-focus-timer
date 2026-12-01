module.exports = {
  packagerConfig: {
    asar: true,
    ignore: [
      /^\/\.github(?:\/|$)/,
      /^\/plan(?:\/|$)/,
      /^\/src\/(?!renderer(?:\/|$))/,
      /^\/src\/renderer\/index\.ts$/,
      /^\/(?:tests|dist\/tests)(?:\/|$)/,
      /\.(?:md|png)$/,
      /^\/(?:forge\.config\.js|tsconfig\.json|\.node-version)$/,
    ],
  },
  makers: [{ name: '@electron-forge/maker-zip', platforms: ['win32'] }],
};
