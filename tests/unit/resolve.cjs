// Lets node find "./label" as label.ts, like the build does.
const { registerHooks } = require("node:module");

registerHooks({
  resolve(name, context, next) {
    const isOurs = name.startsWith(".") && context.parentURL?.includes("/src/") && !/\.\w+$/.test(name);
    return next(isOurs ? `${name}.ts` : name, context);
  },
});
