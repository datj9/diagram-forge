import { register } from 'node:module';

const hook = `export const resolve = (specifier, context, next) => {
  if (${JSON.stringify((process.env.BLOCKED_PACKAGES ?? '').split(','))}.includes(specifier)) throw Object.assign(new Error('Cannot find package ' + specifier), { code: 'ERR_MODULE_NOT_FOUND' });
  return next(specifier, context);
};`;
register(`data:text/javascript,${encodeURIComponent(hook)}`);
