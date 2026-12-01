import { Component } from '@angular/core';
import { httpResource } from '@angular/common/http';

interface Health { status: string; service: string; time: string }

@Component({
  selector: 'app-root',
  styleUrl: './app.scss',
  templateUrl: './app.html',
})
export class App {
  protected readonly health = httpResource<Health>(() => '/api/health');
}
