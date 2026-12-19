import { v2 as cloudinary } from 'cloudinary';

export const configureCloudinary = () => {
  cloudinary.config({
    cloud_name: globalThis.__monolithEnv["package-service"].CLOUDINARY_CLOUD_NAME,
    api_key: globalThis.__monolithEnv["package-service"].CLOUDINARY_API_KEY,
    api_secret: globalThis.__monolithEnv["package-service"].CLOUDINARY_API_SECRET,
  });
};

export default cloudinary;
