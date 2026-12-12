import { Storage } from "@google-cloud/storage";
if (!process.env.MILQA_GCS_BUCKET) throw Error("MILQA_GCS_BUCKET is required");
const bucket = new Storage().bucket(process.env.MILQA_GCS_BUCKET);
let deleted=0;
for await (const file of bucket.getFilesStream({prefix:"temporary/"})) {
 const [metadata]=await file.getMetadata();
 const expires=Date.parse(String(metadata.metadata?.expiresAt||metadata.customTime||""));
 if(Number.isFinite(expires)&&expires<=Date.now()){await file.delete({ignoreNotFound:true});deleted++;}
}
console.info(JSON.stringify({event:"milqa.temporary_cleanup",deleted,at:new Date().toISOString()}));
