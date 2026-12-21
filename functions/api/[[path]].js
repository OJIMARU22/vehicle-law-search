import {handleApi} from '../../lib/search-api.mjs';
export const onRequest = context => handleApi(context.request,context.env);
