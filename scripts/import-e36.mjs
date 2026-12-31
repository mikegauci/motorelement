import {createClient} from '@supabase/supabase-js'
import sharp from 'sharp'

if (process.env.VERCEL_ENV === 'production') {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY)
  const {data: car, error} = await db.from('generated_car_images').select('original_storage_path').eq('id','8d1fa7b1-e869-4744-b6d1-7c4431bcd6dc').single()
  if(error || car.original_storage_path !== 'originals/01a2c8a4-03ac-78a3-83a1-a48ae5c72f75') throw Error('E36 source mismatch')
  const photo = await db.storage.from('car-uploads').download(car.original_storage_path)
  if (photo.error || photo.data.size !== 110578) throw Error('E36 upload changed')
  const image = await sharp(Buffer.from(await photo.data.arrayBuffer())).rotate().resize(1600,1200,{fit:'contain',background:'#111214'}).webp({quality:95}).toBuffer()
  const result = await db.storage.from('car-pages').upload('09c30ad8-db6f-467c-9988-7480e4efcc20.webp',image,{contentType:'image/webp',upsert:false})
  if(result.error && result.error.statusCode !== '409') throw result.error
}
