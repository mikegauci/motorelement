import {createClient} from '@supabase/supabase-js'
import sharp from 'sharp'

if (process.env.VERCEL_ENV === 'production') {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
  const {data: car, error} = await db.from('generated_car_images').select('original_storage_path').eq('id','57dedcc0-8060-40eb-90f5-c53708a8ce0d').single()
  if(error || car.original_storage_path !== 'originals/01a2cae1-62cf-70f3-bcd4-4530e72a2f0c') throw Error('C7 source mismatch')
  const photo = await db.storage.from('car-uploads').download(car.original_storage_path)
  if (photo.error || photo.data.size !== 680182) throw Error('C7 upload changed')
  const image = await sharp(Buffer.from(await photo.data.arrayBuffer())).rotate().resize(1600,1200,{fit:'contain',background:'#111214'}).webp({quality:95}).toBuffer()
  const result = await db.storage.from('car-pages').upload('fe499630-0e41-4122-a909-af4fda9278a2.webp',image,{contentType:'image/webp',upsert:false})
  if(result.error && result.error.statusCode !== '409') throw result.error
}
