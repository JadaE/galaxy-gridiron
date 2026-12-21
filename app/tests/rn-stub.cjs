// Test-only: stand-in for 'react-native' so pure modules that read Platform/AppState/InteractionManager can run under tsx.
module.exports = {
  Platform: { OS: 'android', Version: 35, constants: { Release: '15', Manufacturer: 'samsung', Model: 'SM-S921U' }, select: o => o.android ?? o.default },
  AppState: { currentState: 'active', addEventListener: () => ({ remove() {} }) },
  InteractionManager: { runAfterInteractions: fn => { const id = setTimeout(fn, 0); return { cancel: () => clearTimeout(id) }; } },
};
