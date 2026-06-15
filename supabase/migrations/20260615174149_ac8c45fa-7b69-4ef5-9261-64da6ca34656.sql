
CREATE POLICY "Authenticated users can upload campaign photos"
ON storage.objects FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'campaign-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Anyone can view campaign photos"
ON storage.objects FOR SELECT TO public
USING (bucket_id = 'campaign-photos');

CREATE POLICY "Users can update their own campaign photos"
ON storage.objects FOR UPDATE TO authenticated
USING (bucket_id = 'campaign-photos' AND (storage.foldername(name))[1] = auth.uid()::text);

CREATE POLICY "Users can delete their own campaign photos"
ON storage.objects FOR DELETE TO authenticated
USING (bucket_id = 'campaign-photos' AND (storage.foldername(name))[1] = auth.uid()::text);
