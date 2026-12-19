import os
import sys
import json
from PIL import Image

def process_images(input_data):
    images = input_data.get('images', [])
    wilaya_code = str(input_data.get('wilayaCode', '01'))
    output_dir = input_data.get('outputDir')
    crop_percent = float(input_data.get('cropVariationPercent', 2.5))

    if not output_dir:
        output_dir = os.path.abspath(f'web/data/temp_marketplace/wilaya_{wilaya_code}')

    os.makedirs(output_dir, exist_ok=True)

    code_num = 1
    try:
        code_num = int(''.join(c for c in wilaya_code if c.isdigit())) or 1
    except:
        code_num = 1

    processed_paths = []
    details = []

    for idx, img_path in enumerate(images):
        if not os.path.exists(img_path):
            continue
        try:
            with Image.open(img_path) as im:
                w, h = im.size
                
                # Dynamic percentage based on wilaya code and image index
                # Margins vary between ~1.2% and ~3.8%
                p_left = 0.012 + ((code_num * 7 + idx * 13) % 25) / 1000.0
                p_top = 0.010 + ((code_num * 11 + idx * 17) % 22) / 1000.0
                p_right = 0.014 + ((code_num * 13 + idx * 19) % 26) / 1000.0
                p_bottom = 0.011 + ((code_num * 17 + idx * 23) % 24) / 1000.0

                crop_l = max(2, int(w * p_left))
                crop_t = max(2, int(h * p_top))
                crop_r = max(2, int(w * p_right))
                crop_b = max(2, int(h * p_bottom))

                cropped = im.crop((crop_l, crop_t, w - crop_r, h - crop_b))
                
                # Convert palette/RGBA modes to RGB for universal JPEG output
                if cropped.mode in ('RGBA', 'P', 'LA'):
                    cropped = cropped.convert('RGB')
                elif cropped.mode != 'RGB':
                    cropped = cropped.convert('RGB')

                # Slight quality variation (94-98) to alter compression artifacts and perceptual hash
                q = 94 + ((code_num + idx) % 5)

                out_filename = f'wilaya_{wilaya_code}_photo_{idx + 1}.jpg'
                out_path = os.path.join(output_dir, out_filename)
                
                # Save without original metadata/EXIF to prevent hardware signature tracking
                cropped.save(out_path, 'JPEG', quality=q, optimize=True)

                processed_paths.append(out_path)
                details.append({
                    'original': [w, h],
                    'cropped': list(cropped.size),
                    'margins': [crop_l, crop_t, crop_r, crop_b],
                    'quality': q,
                    'file': out_path
                })
        except Exception as e:
            # Fallback to original image if processing encounters any issue
            processed_paths.append(img_path)
            details.append({
                'error': str(e),
                'fallback': img_path
            })

    return {
        'success': True,
        'wilayaCode': wilaya_code,
        'processedImages': processed_paths,
        'details': details
    }

if __name__ == '__main__':
    try:
        raw = sys.stdin.read()
        if not raw.strip():
            print(json.dumps({'success': False, 'error': 'No input provided'}))
            sys.exit(0)
        data = json.loads(raw)
        result = process_images(data)
        print(json.dumps(result))
    except Exception as e:
        print(json.dumps({'success': False, 'error': str(e)}))

