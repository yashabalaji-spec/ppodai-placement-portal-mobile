import { API_BASE_URL } from '../config/api';
import { ApiClient } from './ApiClient';

export const apiClient = new ApiClient(API_BASE_URL);
