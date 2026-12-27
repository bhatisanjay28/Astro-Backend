import { freezeLibrary, seedLibrary } from "../src/transit/content";
import { TransitStore } from "../src/transit/repository";
const store = new TransitStore(process.env);
await seedLibrary(store);
const result = await freezeLibrary(store, "initial-approved-editorial");
console.log("Library revision", result.revision, Object.keys(result.payload).length);
