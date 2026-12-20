-- Owner-delegated editorial review can publish informational pages without
-- attributing a human expert or staff attestation to an automated reviewer.
-- The independent source, rule, and report approval requirements are unchanged.
alter table public.vastu_pages add column review_method text not null default 'staff'
  check (review_method in ('staff','owner_delegated_editorial'));
alter table public.vastu_pages drop constraint vastu_pages_check;
alter table public.vastu_pages add constraint vastu_pages_publication_review_check
  check (
    status <> 'published' or (
      reviewed_at is not null and nullif(btrim(review_note),'') is not null and
      (
        (review_method = 'staff' and reviewed_by is not null) or
        (review_method = 'owner_delegated_editorial' and reviewed_by is null)
      )
    )
  );

-- Original bilingual seed was re-reviewed for its narrow information scope.
-- No automated interpretation, engineering advice, or expert qualification
-- is approved by this editorial publication.
update public.vastu_pages
set sections = jsonb_set(sections,'{1,text}',
  to_jsonb(case when lang='en' then
    'In their historical contexts, Iyer’s Bṛhat Saṃhitā 53.118 (GRETIL Sanskrit edition 52.116) and Agni Purāṇa 106.18–19 describe southeast cooking and northeast worship spaces. These are historical arrangements; individual rule reviews are pending.'
  else
    'ऐतिहासिक संदर्भों में अय्यर की बृहत्संहिता 53.118 (GRETIL संस्कृत संस्करण 52.116) और अग्निपुराण 106.18–19 दक्षिण-पूर्व में रसोई तथा उत्तर-पूर्व में पूजा स्थान का वर्णन करते हैं। ये ऐतिहासिक विन्यास हैं; व्यक्तिगत नियमों की समीक्षा लंबित है।'
  end))
where slug='residential' and status='draft' and lang in ('en','hi');

update public.vastu_pages
set sections = jsonb_set(sections,'{1,text}',
  to_jsonb(case when lang='en' then
    'The checklist will compare rooms once an independently reviewed rule release is available. You can use the direction finder now.'
  else
    'स्वतंत्र समीक्षा के बाद अनुमोदित नियम संस्करण उपलब्ध होने पर कक्षों की तुलना की जाएगी। दिशा ज्ञात करने का उपकरण अभी उपयोग कर सकते हैं।'
  end))
where slug='tools' and status='draft' and lang in ('en','hi');

update public.vastu_pages
set sections=sections||jsonb_build_array(jsonb_build_object(
  'title',case when lang='en' then 'What happens next' else 'आगे क्या होगा' end,
  'text',case when lang='en' then
    'Your enquiry will be recorded for staff review. Expert availability and scope will be confirmed before any individual assessment or plan invitation.'
  else
    'आपका अनुरोध टीम की समीक्षा के लिए दर्ज होगा। व्यक्तिगत आकलन या योजना भेजने का निमंत्रण देने से पहले विशेषज्ञ की उपलब्धता और दायरे की पुष्टि होगी।'
  end))
where slug='consultation' and status='draft' and lang in ('en','hi');

update public.vastu_pages
set status='published',review_method='owner_delegated_editorial',reviewed_by=null,reviewed_at=now(),
  review_note='Owner directed public informational launch on 2026-12-20. Automated editorial and bilingual review completed; historical references checked against cited translations and Sanskrit witnesses. No independent human expert attestation or automated rule approval is recorded.'
where status='draft' and slug in ('home','residential','industrial','office','tools','learn','consultation') and lang in ('en','hi');

update public.vastu_sources set verification_note =
  'Automated textual cross-check 2026-12-20: Iyer 53.118 matches the Sanskrit GRETIL 52.116 and alternative chapter 53.116 numbering. Independent qualified reviewer verification pending.'
where work_key='brihat-samhita' and verified_at is null;
update public.vastu_sources set verification_note =
  'Automated textual cross-check 2026-12-20: Sanskrit Anandashram 106.18–19 and cited English translation agree on southeast cooking and northeast worship. Independent qualified reviewer verification pending.'
where work_key='agni-purana' and verified_at is null;
