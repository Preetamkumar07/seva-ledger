CC ?= gcc
CFLAGS = -O2 -Wall -Wextra -std=c99

all: libfefo.so fefo_cli

libfefo.so: fefo.c fefo.h
	$(CC) $(CFLAGS) -fPIC -shared fefo.c -o libfefo.so

fefo_cli: fefo.c fefo.h
	$(CC) $(CFLAGS) -DFEF0_CLI -DFEFO_CLI fefo.c -o fefo_cli

clean:
	rm -f libfefo.so fefo.dll fefo_cli fefo_cli.exe
