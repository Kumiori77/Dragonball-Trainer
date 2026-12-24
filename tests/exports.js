const names = [
  'data/characters','data/items','data/tournament',
  'core/battle','core/rules','core/roster',
  'ai/common','ai/legacy','ai/model-data','ai/v2','ai/v31','ai/v4','ai/index'
];
export const E = Object.assign({}, ...(await Promise.all(names.map(name => import('../js/'+name+'.js')))));
