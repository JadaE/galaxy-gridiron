// Test-only: stand-in for 'react-native' so pure modules that read Platform/AppState can run under tsx.
const stub = {
  Platform: { OS: 'android', Version: 35, constants: { Release: '15', Manufacturer: 'samsung', Model: 'SM-S921U' }, select: o => o.android ?? o.default },
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
};
// Match React Native 0.88, which removed InteractionManager: touching it throws, so no code can rely on it.
Object.defineProperty(stub, 'InteractionManager', {
  enumerable: false,
  get() { throw new Error('InteractionManager has been removed from react-native core'); },
});
module.exports = stub;
