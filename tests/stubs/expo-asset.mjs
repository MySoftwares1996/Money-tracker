// expo-asset is a native module; under node there are no bundled assets, so the font loader is given its fonts directly.
export const Asset = { fromModule() { throw new Error('no bundled assets under node'); } };
export default { Asset };
