import apiClient from '../api/apiClient';
import { unwrapEnvelope } from '../../utils/dtoMappers';
import { compressImageForUpload } from '../../utils/imageCompression';

/**
 * AWS S3 Image Upload Service (with client-side compression & extended timeout)
 */
export const uploadService = {
  uploadImage: async (file, folder = 'general') => {
    const preparedFile = await compressImageForUpload(file, folder);
    const formData = new FormData();
    formData.append('file', preparedFile);
    formData.append('folder', folder);

    const response = await apiClient.post('/uploads', formData, {
      timeout: 60000,
    });
    const data = unwrapEnvelope(response);
    return {
      success: true,
      url: data?.url,
      key: data?.key,
    };
  },
};

export default uploadService;
