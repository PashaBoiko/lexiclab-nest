export type ICognitoErrorResponse = {
  error: string;
  error_description?: string;
};

export type ICognitoTokenResponse = {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  token_type: 'Bearer';
  expires_in: number;
};

export type ICognitoUserInfoResponse = {
  sub: string;
  email?: string;
};
