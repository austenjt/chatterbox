import { TestBed } from '@angular/core/testing';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { authInterceptor } from './auth.interceptor';
import { AuthService } from './auth.service';

describe('authInterceptor', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
        { provide: AuthService, useValue: { getToken: async () => 'tok' } },
      ],
    });
  });

  it('adds the token to API calls', async () => {
    TestBed.inject(HttpClient).get('/api/me').subscribe();
    await new Promise((r) => setTimeout(r));
    const req = TestBed.inject(HttpTestingController).expectOne('/api/me');
    expect(req.request.headers.get('Authorization')).toBe('Bearer tok');
  });

  it('never sends the token elsewhere', () => {
    TestBed.inject(HttpClient).get('https://example.com/x').subscribe();
    const req = TestBed.inject(HttpTestingController).expectOne('https://example.com/x');
    expect(req.request.headers.has('Authorization')).toBe(false);
  });
});
