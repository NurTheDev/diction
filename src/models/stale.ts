import mongoose,{models,type Schema} from 'mongoose';

/** Does the compiled model know every field of today's schema, inside lists too? */
const knows=(old:Schema,now:Schema):boolean=>Object.entries(now.paths).every(([path,type])=>{
  const had=old.path(path);
  return !!had&&(!type.schema||!!had.schema&&knows(had.schema,type.schema));
});

/**
 * `models.X||model(...)` keeps whatever shape a dev server compiled first, so a field added afterwards is
 * dropped by Mongoose without a word until the whole server restarts. Call this just before it: a cached
 * model that lacks a field is thrown away. A production process has nothing cached, so it is unaffected.
 */
export function dropStale(name:string,schema:Schema):void{
  if(models[name]&&!knows(models[name].schema,schema))mongoose.deleteModel(name);
}
