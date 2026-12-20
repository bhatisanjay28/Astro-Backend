-- Private quarantine bucket. No anon/authenticated object policies are added.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('vastu-plans','vastu-plans',false,5242880,array['image/png','image/jpeg'])
on conflict(id) do nothing;
