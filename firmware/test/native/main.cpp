#include <AgroControl.h>
#include <assert.h>
#include <stdio.h>
using namespace agro;

int main() {
  {
    Controller c;
    assert(!c.pump());
    c.tick(0, 20);
    assert(c.state == State::IDLE);
    assert(!c.manual(0, 10000, 20));
    assert(!c.manual(0, 3000, NAN));
    assert(!c.manual(0, 3000, -1));
    assert(c.manual(0, 3000, 30));
    assert(c.budgetMs == 3000);
    c.tick(3001, 30);
    assert(c.state == State::SOAKING);
    assert(!c.manual(4000, 1000, 30));
    c.tick(33001, 30);
    assert(c.state == State::COOLDOWN);
    c.tick(63001, 30);
    assert(c.state == State::IDLE);
  }
  {
    Controller c;
    c.config.automatic = true;
    c.tick(0, 20);
    assert(c.pump());
    c.tick(1000, NAN);
    assert(!c.pump());
    assert(c.fault == Fault::SENSOR_INVALID);
    c.tick(2000, 40);
    assert(c.state == State::ERROR);
    assert(c.recover(3000, 40));
    assert(c.state == State::COOLDOWN);
  }
  {
    Controller c;
    c.config.automatic = true;
    c.config.maxAttempts = 1;
    c.tick(0, 20);
    c.tick(3000, 20);
    c.tick(33000, 20);
    c.tick(63000, 20);
    assert(c.fault == Fault::ATTEMPT_LIMIT);
    assert(!c.pump());
  }
  {
    Controller c;
    c.config.automatic = true;
    c.budgetMs = 29000;
    c.tick(0, 20);
    assert(c.fault == Fault::RUNTIME_LIMIT);
    assert(!c.pump());
    assert(!c.recover(1000, 40));
  }
  {
    Controller c;
    c.config.automatic = true;
    uint32_t start = 0xfffffff0u;
    c.tick(start, 20);
    assert(c.pump());
    c.tick(start + 3000u, 40);
    assert(!c.pump());
    assert(c.runtimeMs == 3000);
    c.tick(start + 33000u, 40);
    c.tick(start + 63000u, 56);
    assert(c.state == State::IDLE);
    c.tick(start + 64000u, 40);
    assert(!c.pump());
  }
  {
    Controller c;
    c.fail(Fault::HARDWARE_LOCKED);
    assert(!c.manual(1000, 3000, 40));
    assert(!c.recover(2000, 40));
    Calibration cal;
    assert(!cal.valid());
    cal.dry = 3200;
    cal.wet = 1200;
    assert(cal.valid());
    assert(cal.index(2200) == 50);
    assert(isnan(cal.index(0)));
    assert(isnan(cal.index(4095)));
    Config config;
    config.target = 36;
    assert(!config.valid());
  }
  puts("6 grupos de testes C++ passaram: estados, sensor, limites, rollover, trava e calibração.");
  return 0;
}
