function inlineVegaEnv() {
  const values = {
    SUPABASE_URL: typeof process.env.SUPABASE_URL === 'string' ? process.env.SUPABASE_URL.trim() : '',
    SUPABASE_ANON_KEY: typeof process.env.SUPABASE_ANON_KEY === 'string' ? process.env.SUPABASE_ANON_KEY.trim() : '',
    LOGO_UPLOAD_ORIGIN: typeof process.env.LOGO_UPLOAD_ORIGIN === 'string' ? process.env.LOGO_UPLOAD_ORIGIN.trim() : '',
  };
  return {
    visitor: {
      MemberExpression(path) {
        const object = path.get('object');
        if (!object.matchesPattern('process.env')) return;
        if (path.node.computed) return;
        const property = path.node.property;
        if (!property || property.type !== 'Identifier') return;
        if (!Object.prototype.hasOwnProperty.call(values, property.name)) return;
        path.replaceWithSourceString(JSON.stringify(values[property.name]));
      },
    },
  };
}

module.exports = {
  presets: ['module:@react-native/babel-preset'],
  plugins: [inlineVegaEnv],
};
